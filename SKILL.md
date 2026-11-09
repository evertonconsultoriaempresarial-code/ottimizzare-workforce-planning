> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

SKILL VIA

Guia que ensina a IA a construir o sistema

Convenções
Este é o guia operacional para construir o OTTIMIZZARE Workforce Planning — plataforma web multi-tenant que
dimensiona equipes por setor usando a Metodologia de Dimensionamento OTZ (Workforce Planning) e gera
recomendações via IA do Claude. Leia este arquivo ANTES de escrever qualquer linha de código.
Caminho de build: Claude Code + Supabase (caminho técnico).
Isso foi escolhido porque você pediu explicitamente: "Quero fazer o sistema no CLAUD... já colocando a IA integrada
do Claud para análise dos relatórios". Como o Claude será tanto a ferramenta de desenvolvimento quanto o motor de
IA das recomendações, Claude Code + Supabase é o caminho natural — mais flexível e mantido com assistência de
IA. Não migre para Lovable.
Backend é SEMPRE Supabase (não negociável):
PostgreSQL gerenciado com RLS habilitado em todas as tabelas
Auth por e-mail e senha (RF-01), com redirecionamento por papel
Storage para os POPs baixados do Drive, separados por setor (resposta Q3)
Edge Functions (Deno) para toda lógica server-side: cálculos OTZ e chamada à IA do Claude
Realtime e Cron quando necessário (este projeto não exige Cron — não há alertas automáticos externos, apenas
visualização no sistema, resposta Q4)
Frontend: React + Tailwind (conforme docs/PAGINAS.md). Sem Next.js/Vue/Angular desnecessários — SPA React
sobre Supabase.
Nomenclatura (obrigatória, idêntica a docs/DEPARA.md):
Tabelas e colunas: inglês, snake_case (ex: companies, company_id, created_at)
RPCs/funções SQL: snake_case (ex: current_company_id(), is_master())
Edge Functions: kebab-case (ex: create-company-client, cálculo e IA)
Rotas de página: kebab-case conforme docs/PAGINAS.md
Papéis de usuário (fixos, de docs/PROCESSO.md):
master = Administrador OTTIMIZZARE — cadastra e gerencia todas as empresas-clientes
company_manager = Gestor da Empresa-Cliente (ex: Promed) — vê e edita apenas os próprios dados

(colaboradores, setores, POPs, indicadores) — resposta Q1
Metodologia OTZ — os 5 indicadores são fórmulas FIXAS (não inventar):
Clientes por colaborador = nº de Conveniadas ÷ nº de colaboradores do setor
Carga operacional = tarefas mapeadas por colaborador
Complexidade documental = nº de POPs executados/mantidos por setor
Horas produtivas disponíveis = horas diárias do setor vs demanda estimada

Índice de ocupação = demanda operacional ÷ capacidade instalada
A IA do Claude entra depois dos cálculos: gera recomendações interpretativas em texto e sugere redistribuição de
colaboradores entre setores (resposta Q2). Os números vêm das fórmulas; a IA interpreta.
---

Ordem de implementação recomendada
Siga a ordem de dependência das 3 fases de docs/PLANO.md. Não pule etapas — cada uma depende da anterior.
Fase 1 — Fundação (schemas + auth + isolamento):
1.

Criar todas as tabelas de db/schemas.sql na ordem: companies -> profiles -> setores -> colaboradores ->
POPs/tarefas -> indicadores/recomendações.

2.

Criar as funções auxiliares current_company_id() e is_master() como SECURITY DEFINER (evita recursão
de RLS).

3.

Habilitar RLS em cada tabela e escrever policies por operação (SELECT/INSERT/UPDATE/DELETE).

4.

Configurar Supabase Auth (e-mail/senha) e o trigger que cria profiles no signup.

5.

Testar isolamento multi-tenant: um gestor NUNCA pode ver dados de outra empresa.

Fase 2 — Núcleo funcional (páginas + functions de cálculo):
6.

Páginas de autenticação e redirecionamento por papel (docs/PAGINAS.md).

7.

Painel Master: cadastro/gestão de empresas-clientes (create-company-client).

8.

Painel Gestor: CRUD de setores, colaboradores, POPs/tarefas.

9.

Upload de POPs para Storage, separados por setor (resposta Q3).

10. Edge Functions de cálculo dos 5 indicadores OTZ.
Fase 3 — IA + polimento:
11. Edge Function que chama a IA do Claude para recomendações interpretativas e sugestão de redistribuição
(resposta Q2).
12. Dashboards de indicadores e visualização das recomendações no sistema.
13. Estados vazio/erro/loading, responsividade mobile, polimento final.
---

Como usar cada documento durante o desenvolvimento
docs/PRD.md — Leia PRIMEIRO, uma vez, para entender o "porquê": consultoria OTTIMIZZARE, os 555
Conveniadas da Promed, a dor de dimensionar por dados e não por percepção. Volte a ele quando uma decisão de
produto estiver ambígua.
docs/PRS.md — Fonte dos requisitos testáveis (RF-01 a RF-xx). Antes de considerar uma feature pronta,
confirme que o RF correspondente está satisfeito. Ex: RF-03 (isolamento multi-tenant) é critério de aceite de
QUALQUER tabela nova.
db/schemas.sql — Fonte canônica do modelo de dados. Nunca crie uma tabela ou coluna que não esteja
aqui. Se precisar de algo novo, primeiro atualize este arquivo e o DEPARA.
docs/PLANO.md — Seu roteiro de fases. Consulte no início de cada fase para saber o escopo e a ordem.
docs/FUNCTIONS.md — Antes de codar QUALQUER Edge Function ou RPC, releia a entrada dela aqui. Use os
nomes literalmente (kebab-case para Edge Functions). Itens marcados [EXTENSÃO] são regras do PROCESSO

sem detalhe na ESTRUTURA — trate com cuidado.
docs/PAGINAS.md — Antes de construir uma página, releia a seção dela: rota, papel que acessa, componentes,
estados. Respeite os papéis master e company_manager.
docs/DEPARA.md — Consulte ANTES de criar tabela/function/página nova, para não duplicar e garantir que
nenhuma tabela/function/página fique órfã. É o elo banco !” backend !” frontend.
---

Gates de qualidade
Antes de marcar qualquer etapa como "pronta", verifique:
[ ] RLS habilitado na tabela nova, com policies por operação, usando current_company_id() / is_master().
[ ] Isolamento testado: logado como gestor da Promed, não é possível ler/editar dados de outra empresa (RF-03).
[ ] Nomenclatura bate exatamente com docs/DEPARA.md (snake_case no banco, kebab-case nas Edge
Functions, rotas conforme PAGINAS.md).
[ ] Tabela/function existe em db/schemas.sql / docs/FUNCTIONS.md — nada criado "por fora".
[ ] Fórmulas OTZ corretas: os 5 indicadores calculam exatamente como definido (clientes/colaborador, carga
operacional, complexidade documental, horas produtivas, índice de ocupação).
[ ] IA do Claude recebe os números já calculados e devolve texto de recomendação + sugestão de redistribuição
(não reinventa os cálculos).
[ ] Estados vazio/erro/loading implementados em toda página e formulário.
[ ] Papéis respeitados: página/ação só acessível ao papel correto (master vs company_manager).
[ ] Upload de POP vai para Storage separado por setor e respeita o tenant.
[ ] Responsivo em desktop e mobile (sistema é só web, resposta Q4).
---

O que NÃO fazer
NÃO usar outro banco (Firebase, MongoDB, etc.). O backend é Supabase, sempre.
NÃO migrar o build para Lovable — este projeto é Claude Code + Supabase por decisão explícita do cliente.
NÃO criar tabela, coluna, function ou rota que não esteja em db/schemas.sql / docs/FUNCTIONS.md /
docs/PAGINAS.md. Se precisar, atualize os docs primeiro.
NÃO pular ou adiar RLS "por enquanto". Toda tabela nasce com RLS e policies — isolamento multi-tenant é regra
central (RF-03).
NÃO misturar os papéis master e company_manager. Gestor jamais vê/gerencia outras empresas; Master não
opera dentro do tenant como se fosse gestor exceto onde o PROCESSO permitir.
NÃO deixar a IA inventar os números dos indicadores OTZ. As fórmulas são fixas e calculadas no backend; a IA só
interpreta e recomenda.
NÃO implementar alertas por e-mail/WhatsApp/Cron — o cliente pediu visualização somente no sistema
(resposta Q4).
NÃO criar integrações com ERPs/planilhas externas — tudo é cadastrado do zero na plataforma (resposta Q5).
A única entrada externa é o upload de POPs do Drive para o Storage.
NÃO usar N8N nem Zapier. Automação, se necessária, é Edge Functions (+ Cron do Supabase).
NÃO usar nomes em português no banco ou inconsistentes com docs/DEPARA.md.
NÃO expor chaves da API do Claude no frontend — toda chamada de IA passa por Edge Function.

Construído com o Builder
Da ideia ao sistema em produção.
