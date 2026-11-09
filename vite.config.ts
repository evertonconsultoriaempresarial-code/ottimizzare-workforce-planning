import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// As variáveis seguem os nomes do README do pacote (SUPABASE_URL, SUPABASE_ANON_KEY).
// Só essas duas são injetadas no bundle do navegador. SUPABASE_SERVICE_ROLE_KEY
// NUNCA entra no frontend: ela é usada apenas por scripts locais e Edge Functions.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.SUPABASE_URL': JSON.stringify(env.SUPABASE_URL ?? ''),
      'import.meta.env.SUPABASE_ANON_KEY': JSON.stringify(env.SUPABASE_ANON_KEY ?? ''),
    },
  }
})
