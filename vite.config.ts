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
    // Demonstração (DEMO_BACKEND=http://127.0.0.1:54321): o servidor do app repassa as
    // chamadas do Supabase ao backend simulado, no mesmo endereço do app.
    server: env.DEMO_BACKEND
      ? {
          allowedHosts: true,
          proxy: Object.fromEntries(['/auth/v1', '/rest/v1', '/functions/v1', '/storage/v1'].map((p) => [p, { target: env.DEMO_BACKEND, changeOrigin: true }])),
        }
      : { host: '::', port: 8080 }, // porta usada pelo preview do Lovable
    define: {
      // No Lovable Cloud as variáveis vêm como VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY.
      'import.meta.env.SUPABASE_URL': JSON.stringify(env.SUPABASE_URL || env.VITE_SUPABASE_URL || ''),
      'import.meta.env.SUPABASE_ANON_KEY': JSON.stringify(
        env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '',
      ),
    },
  }
})
