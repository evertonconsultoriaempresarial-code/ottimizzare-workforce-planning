> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

Plano de desenvolvimento
Fases e entregas, na ordem certa

Visão geral do plano
Este plano descreve a construção do OTTIMIZZARE Workforce Planning — a plataforma web multi-tenant que
dimensiona equipes por setor usando a Metodologia OTZ (Workforce Planning) e gera recomendações via IA do
Claude. O build é feito com Claude Code + Supabase (caminho técnico, conforme você pediu: "quero fazer o sistema
no Claude... com a IA integrada do Claude"). O backend é sempre Supabase (PostgreSQL + Auth email/senha +
Storage + Edge Functions + RLS). O frontend é React + Tailwind.
As 3 fases seguem a ordem de dependência obrigatória: primeiro a Fundação (banco, autenticação multi-tenant,
layout e login), depois a Construção das funcionalidades reais (cadastros, upload de POPs, cálculo dos 5 indicadores
OTZ e análise da IA do Claude) e por fim o Polimento e lançamento (estados vazio/erro/loading, responsividade e
deploy).
---

Fase 1 — Fundação
Entregável: projeto Claude Code criado, banco Supabase completo rodando, autenticação por e-mail/senha
funcionando com separação Master × Gestor, e layout base com rotas protegidas por papel.
Tabelas envolvidas: companies, profiles, sectors, employees, conveniadas, pops, sector_indicators,
ai_analyses (todas via db/schemas.sql).

Functions envolvidas: helpers de RLS current_company_id() e is_master(); policies de todas as tabelas; bucket
privado pops.
Páginas envolvidas: /login, shell de layout com roteamento por role (redireciona Master -> /master/companies,
Gestor -> /dashboard).
Checklist:
[ ] Criar o projeto no Claude Code e conectar ao projeto Supabase (chaves e variáveis de ambiente)
[ ] Rodar db/schemas.sql no Supabase (todas as 8 tabelas, índices, CHECKs e helpers current_company_id()/
is_master())

[ ] Habilitar RLS e aplicar todas as policies da tabela de RLS do ESTRUTURA.md (regra do tenant: company_id =
current_company_id() OU is_master())

[ ] Criar o bucket privado pops no Storage com policy por pasta company_id/
[ ] Implementar a página /login (Supabase Auth email + senha) com redirecionamento conforme role
[ ] Montar o layout base com rotas protegidas e menu diferente para Master e Gestor
---

Fase 2 — Construção
Entregável: todo o fluxo operacional funcionando — Master cadastra empresas-clientes e seus gestores; o gestor
cadastra setores, colaboradores, Conveniadas e POPs; o sistema calcula os 5 indicadores OTZ; e a IA do Claude gera
diagnóstico + sugestões de redistribuição.
Tabelas envolvidas: todas as de dados, com destaque para sector_indicators (snapshots dos 5 indicadores) e
ai_analyses (diagnósticos da IA).

Functions envolvidas: Edge Function create-company-client, RPCs calculate_sector_indicators/
calculate_company_indicators, Edge Functions upload-pop e generate-ai-analysis (API da Anthropic /

Claude Sonnet 4.6).
Páginas envolvidas: /master/companies, /master/companies/new, /master/companies/:companyId,
/dashboard, /company-profile, /sectors, /employees, /conveniadas, /pops, /indicators, /ai-analysis.

Checklist:
[ ] Painel master: /master/companies + /master/companies/new com Edge Function create-company-client
(cria empresa, usuário gestor no Auth e profiles)
[ ] Cadastros do gestor: /company-profile (B2B/B2C), /sectors (horas produtivas), /employees (tarefas por
colaborador) e /conveniadas (contratos ativos)
[ ] Página /pops com Edge Function upload-pop (salva no Storage company_id/sector_id/ e cria linha em
pops)

[ ] Implementar RPCs calculate_sector_indicators e calculate_company_indicators e a página
/indicators com tabela por setor e status (overload/balanced/idle)

[ ] Edge Function generate-ai-analysis chamando a API do Claude (Sonnet 4.6) + página /ai-analysis com
diagnóstico, sugestões de redistribuição e histórico
[ ] /dashboard do gestor e /master/companies/:companyId consolidando status dos setores e atalhos
---

Fase 3 — Polimento e lançamento
Entregável: aplicação robusta e pronta para uso real — estados de vazio/erro/carregando em todas as telas,
responsividade desktop/mobile, Edge Function de desativação de empresa e deploy em produção.
Tabelas envolvidas: companies (soft-delete via active).
Functions envolvidas: Edge Function deactivate-company.
Páginas envolvidas: todas (refinamento de UX) + ação de desativar em /master/companies.
Checklist:
[ ] Adicionar estados vazio/erro/loading em todas as listas e nos botões de cálculo e de análise da IA
[ ] Garantir responsividade (desktop e mobile) e revisar o fluxo de login/redirecionamento por papel
[ ] Implementar Edge Function deactivate-company e a ação de desativar/reativar empresa no painel master
[ ] Testar o multi-tenant ponta a ponta (gestor não enxerga outra empresa; Master enxerga todas) e validar as
fórmulas OTZ com dados da Promed (555 Conveniadas)
[ ] Fazer o deploy em produção e configurar variáveis de ambiente (chave da Anthropic, Supabase service role)
