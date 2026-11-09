> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

Estrutura técnica
Banco de dados completo, backend e páginas do sistema

Caminho de build escolhido: Claude Code + Supabase. Você disse explicitamente "Quero fazer o sistema no
CLAUD... já colocando a IA integrada do Claude para análise dos relatórios". Isso sinaliza capacidade/intenção de
usar desenvolvimento assistido por IA com acesso a código, então o caminho técnico (Claude Code sobre
Supabase) é o adequado — ele dá flexibilidade total para implementar as fórmulas da metodologia OTZ, as Edge
Functions de análise e a integração com a API da Anthropic (Claude) que você pediu para gerar as recomendações.
O backend é sempre Supabase (PostgreSQL + Auth + Storage + Edge Functions + RLS). O time técnico escolhe a
stack de frontend sobre o Supabase (recomendo React + Tailwind por compatibilidade e deploy simples).

Estrutura Técnica — OTTIMIZZARE Workforce Planning
Toda a nomenclatura abaixo (tabelas, colunas, functions, rotas) é a fonte de verdade reusada literalmente pelos
documentos seguintes (PRD, SQL, plano, de-para).
---

1. Modelo de dados
companies
Propósito: representa cada empresa-cliente da OTTIMIZZARE (ex: Promed) e também identifica a própria
OTTIMIZZARE como tenant master.
id uuid PK default gen_random_uuid()
name text NOT NULL — nome da empresa (ex: "Promed")
client_type text NOT NULL — tipo de cliente atendido: b2b ou b2c (CHECK)
is_master boolean NOT NULL default false — true apenas para a OTTIMIZZARE
active boolean NOT NULL default true — permite desativar o acesso
created_by uuid FK -> auth.users(id) — qual Master cadastrou
created_at timestamptz NOT NULL default now()

Índices: idx_companies_active (active), idx_companies_created_by (created_by)

profiles
Propósito: liga cada usuário autenticado (auth.users) à sua empresa e ao seu papel.
id uuid PK FK -> auth.users(id) — mesmo id do usuário Supabase Auth
company_id uuid FK -> companies(id) NOT NULL
role text NOT NULL — master (OTTIMIZZARE) ou company_manager (gestor da empresa-cliente) (CHECK)
full_name text
email text NOT NULL
created_at timestamptz NOT NULL default now()

Índices: idx_profiles_company_id (company_id), idx_profiles_role (role)

sectors
Propósito: cada setor cadastrado por uma empresa-cliente (ex: Medicina do Trabalho, Administrativo).
id uuid PK default gen_random_uuid()
company_id uuid FK -> companies(id) NOT NULL
name text NOT NULL — nome do setor
daily_productive_hours numeric NOT NULL default 0 — horas produtivas diárias disponíveis do setor
created_at timestamptz NOT NULL default now()

Índices: idx_sectors_company_id (company_id)

employees
Propósito: colaboradores cadastrados por setor, base para o cálculo de clientes/colaborador e carga.
id uuid PK default gen_random_uuid()
company_id uuid FK -> companies(id) NOT NULL
sector_id uuid FK -> sectors(id) NOT NULL
full_name text NOT NULL
tasks_per_employee integer NOT NULL default 0 — quantidade de tarefas mapeadas por colaborador (carga

operacional)
created_at timestamptz NOT NULL default now()

Índices: idx_employees_company_id (company_id), idx_employees_sector_id (sector_id)

conveniadas
Propósito: contratos ativos/permanentes (clientes/Conveniadas) da empresa — ex: os 555 da Promed — que geram
carga administrativa contínua.
id uuid PK default gen_random_uuid()
company_id uuid FK -> companies(id) NOT NULL
name text NOT NULL — nome da conveniada/contrato
active boolean NOT NULL default true — contrato ativo e permanente
notes text — observações (ASO, PCMSO, vencimentos etc.)
created_at timestamptz NOT NULL default now()

Índices: idx_conveniadas_company_id (company_id), idx_conveniadas_active (active)

pops
Propósito: Procedimentos Operacionais Padrão por setor (inclusive os baixados do Drive), define a complexidade
documental.
id uuid PK default gen_random_uuid()
company_id uuid FK -> companies(id) NOT NULL
sector_id uuid FK -> sectors(id) NOT NULL
title text NOT NULL — nome do POP
storage_path text — caminho no Supabase Storage do arquivo anexado (upload manual por setor)
created_at timestamptz NOT NULL default now()

Índices: idx_pops_company_id (company_id), idx_pops_sector_id (sector_id)

sector_indicators

Propósito: snapshot dos cinco indicadores OTZ calculados para um setor em um momento, formando histórico de
evolução.
id uuid PK default gen_random_uuid()
company_id uuid FK -> companies(id) NOT NULL
sector_id uuid FK -> sectors(id) NOT NULL
clients_per_employee numeric — nº de conveniadas ÷ nº de colaboradores do setor
operational_load numeric — total de tarefas mapeadas por colaborador
documental_complexity integer — quantidade de POPs do setor
available_productive_hours numeric — horas produtivas disponíveis vs demanda
occupancy_index numeric — relação demanda operacional ÷ capacidade instalada
status text — resultado: overload (sobrecarga), balanced (equilíbrio), idle (ociosidade) (CHECK)
calculated_at timestamptz NOT NULL default now()

Índices: idx_sector_indicators_company_id (company_id), idx_sector_indicators_sector_id
(sector_id), idx_sector_indicators_calculated_at (calculated_at)

ai_analyses
Propósito: armazena cada análise da IA (diagnóstico textual + sugestões de redistribuição) gerada para uma empresa.
id uuid PK default gen_random_uuid()
company_id uuid FK -> companies(id) NOT NULL
summary text NOT NULL — diagnóstico interpretativo gerado pela IA
redistribution_suggestions jsonb — sugestões estruturadas de realocação entre setores
model_used text — modelo de IA utilizado (ex: claude-sonnet-4.6)
requested_by uuid FK -> auth.users(id)
created_at timestamptz NOT NULL default now()

Índices: idx_ai_analyses_company_id (company_id), idx_ai_analyses_created_at (created_at)
---

2. RLS e autenticação
Autenticação: Supabase Auth com email + senha (exatamente como você pediu: "cadastro do cliente simples com
email e senha"). Sem OAuth/magic link, pois o acesso é controlado — apenas a OTTIMIZZARE cria os acessos das
empresas-clientes. Cada usuário tem uma linha em profiles com company_id e role.
Helper (function SECURITY DEFINER): current_company_id() retorna o company_id do usuário logado e
is_master() retorna true se role = 'master'. Usadas em todas as policies para evitar recursão.

Todas as tabelas de dados têm RLS habilitado. Regra geral do tenant: um registro só é visível se company_id =
current_company_id() OU is_master().

Tabela

SELECT

INSERT

UPDATE

DELETE

compani
es

Master vê todas; manager vê só
a própria

Só Master

Master qualquer; manager só a
própria (sem mudar is_master)

Só Master (ou
soft-delete via active)

profiles

Master vê todos; manager vê só
os da própria empresa

Só Master (cria o gestor ao
cadastrar empresa)

Master; o próprio usuário edita o
próprio nome

Só Master

Tabela

SELECT

INSERT

UPDATE

DELETE

sectors

Master ou manager da mesma
empresa

Manager da própria
empresa ou Master

Manager da própria empresa ou
Master

Manager da própria
empresa ou Master

employe
es

Master ou manager da mesma
empresa

Manager da própria
empresa ou Master

idem

idem

conveni
adas

Master ou manager da mesma
empresa

Manager da própria
empresa ou Master

idem

idem

pops

Master ou manager da mesma
empresa

Manager da própria
empresa ou Master

idem

idem

sector_i
ndicator
s

Master ou manager da mesma
empresa

Via function (service role)
após cálculo

Ninguém (snapshot imutável)

Master ou manager da
mesma empresa

ai_analy
ses

Master ou manager da mesma
empresa

Via Edge Function (service
role)

Ninguém

Master ou manager da
mesma empresa

Storage: bucket pops privado; policy de acesso por pasta company_id/…, lida/escrita só por membros da empresa ou
Master.
---

3. Functions/endpoints
Postgres RPCs
`calculate_sector_indicators(p_sector_id uuid)` — calcula os cinco indicadores OTZ do setor
(clients_per_employee = conveniadas ativas ÷ nº de colaboradores; operational_load = soma de
tasks_per_employee; documental_complexity = contagem de POPs; available_productive_hours =
daily_productive_hours; occupancy_index = demanda ÷ capacidade) e grava um novo snapshot em
sector_indicators, definindo status (overload/balanced/idle). Chamada quando o gestor clica em "Calcular

indicadores".
`calculate_company_indicators(p_company_id uuid)` — roda calculate_sector_indicators para todos os
setores da empresa de uma vez. Chamada no botão "Recalcular empresa".
`current_company_id()` / `is_master()` — helpers de RLS (SECURITY DEFINER).

Supabase Edge Functions (Deno, kebab-case)
`create-company-client` — Master cadastra nova empresa-cliente: cria companies, cria o usuário gestor no Auth
(service role) e a linha em profiles com role=company_manager. Chamada na ação de cadastro do painel
master.
`generate-ai-analysis` — reúne os sector_indicators mais recentes da empresa, monta o prompt e chama a
API da Anthropic (Claude) para gerar o diagnóstico textual e as sugestões de redistribuição; grava o resultado em
ai_analyses. Chamada quando o gestor/Master clica em "Solicitar análise da IA". Só executa se os indicadores já

tiverem sido calculados.
`upload-pop` — recebe o arquivo de POP (baixado do Drive), salva no Storage bucket pops sob
company_id/sector_id/ e cria a linha em pops. Chamada no upload manual por setor.

`deactivate-company` — Master desativa (active=false) uma empresa-cliente e bloqueia seus acessos.
Chamada na ação de desativar.

Sem cron jobs: você confirmou que não há alertas automáticos — tudo é sob demanda dentro do sistema.
---

4. Páginas do frontend

Rota

Propósito

O que faz

/login

Entrada única

Login por e-mail e senha; redireciona para o painel conforme
role.

/master/companies

Painel master — lista de
empresas

Master vê todas as empresas-clientes, status e acessa cada
uma.

/master/companies/new

Cadastro de empresa-cliente

Master informa dados da empresa e cria o acesso
(e-mail/senha) do gestor via create-company-client.

/master/companies/:compa
nyId

Visão consolidada de uma
empresa

Master acompanha setores, indicadores e análises da IA
daquela empresa.

/dashboard

Painel do gestor

Visão geral da própria empresa: status de cada setor
(sobrecarga/equilíbrio/ociosidade) e atalhos.

/company-profile

Perfil da empresa

Gestor define tipo de cliente (B2B/B2C) e dados básicos da
empresa.

/sectors

Gestão de setores

Lista, cria e edita setores e suas horas produtivas diárias.

/employees

Gestão de colaboradores

Cadastra colaboradores por setor e tarefas por colaborador
(carga operacional).

/conveniadas

Gestão de
clientes/Conveniadas

Cadastra os contratos ativos permanentes (ex: 555 da Promed).

/pops

Gestão de POPs

Faz upload dos POPs por setor (baixados do Drive) via
upload-pop.

/indicators

Indicadores OTZ

Dispara o cálculo dos cinco indicadores e mostra tabela por
setor com o status.

/ai-analysis

Análise da IA

Solicita a análise, exibe diagnóstico textual e sugestões de
redistribuição; mostra histórico de ai_analyses.

---

5. Integrações externas
Todas chamadas via Supabase Edge Functions (nunca do frontend, para proteger as chaves):
API da Anthropic (Claude) — motor das recomendações interpretativas e sugestões de redistribuição de
colaboradores, exatamente como você pediu ("fazer a IA do Claude"). Modelo recomendado: Claude Sonnet 4.6
(~US$3/Mtok in, US$15/Mtok out) — melhor equilíbrio qualidade/custo para interpretar os indicadores OTZ e redigir
diagnósticos; o volume (análises sob demanda, não em tempo real) mantém o custo baixo. Para relatórios de
máxima profundidade em empresas grandes, pode-se escalar pontualmente para Claude Opus 4.8.

Supabase Storage — guarda os arquivos de POP baixados do Drive e anexados por setor (não é API externa, é
parte do backend Supabase, mas registrado aqui como dependência de armazenamento).
Sem integrações de e-mail/WhatsApp, pois você confirmou que os alertas aparecem somente dentro do sistema.
Sem sincronização automática com o Google Drive — o upload dos POPs é manual por setor (suposição do
processo).

Custos estimados (mensal)
Supabase Pro — R$125/mês (recomendado por multi-tenant com RLS, Storage de POPs e Edge Functions; o
Free tier atende um piloto inicial com poucas empresas).
API Claude (Sonnet 4.6) — pague por uso; com análises sob demanda o gasto tende a ficar em poucos
dólares/mês por empresa-cliente.
Claude Code — ferramenta de desenvolvimento do seu time técnico (não é custo de runtime da aplicação).
