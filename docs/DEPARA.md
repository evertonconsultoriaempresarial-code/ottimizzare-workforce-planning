> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

De-Para

Banco -> backend -> front, rastreado

De-Para — Rastreabilidade OTTIMIZZARE Workforce Planning
Este documento é o elo entre banco, backend e frontend. Todos os nomes abaixo são reusados literalmente da
docs/ESTRUTURA.md: tabelas e RPCs em snake_case, Edge Functions em kebab-case, rotas de página conforme

definidas. Serve para o time técnico (Claude Code + Supabase) conferir que nenhuma tabela, function ou página ficou
órfã.
---

1. Tabela (DB) -> Functions/Endpoints -> Páginas

Tabela

Functions/Endpoints que a tocam

Páginas que a usam

Observação

compa
nies

create-company-client (INSERT),
deactivate-company (UPDATE
active),
calculate_company_indicators (leitura
de escopo), generate-ai-analysis
(leitura de escopo),
current_company_id() / is_master()
(helpers RLS)

/master/companies,
/master/companies/new,
/master/companies/:companyId,
/company-profile, /dashboard

Tenant raiz. Master vê todas;
manager só a própria. is_master=true
só para a OTTIMIZZARE. Criação só
via Edge Function com service role.

profiles

create-company-client (INSERT do
gestor), current_company_id() /
is_master() (leitura de company_id e
role)

/login (resolve role para redirecionar),
/master/companies/new,
/master/companies/:companyId

Liga auth.users -> companies + role
(master/company_manager). Base de
toda policy RLS. Insert só por Master
via Edge Function.

sectors

calculate_sector_indicators (leitura
daily_productive_hours),
calculate_company_indicators (itera
setores), upload-pop (valida
sector_id), generate-ai-analysis
(leitura)

/sectors, /employees, /pops,
/indicators, /ai-analysis,
/master/companies/:companyId

CRUD pelo manager da própria
empresa ou Master.
daily_productive_hours alimenta o
indicador de horas produtivas.

employ
ees

calculate_sector_indicators (conta
colaboradores e soma
tasks_per_employee),
calculate_company_indicators (via
setores)

/employees, /indicators, /dashboard,
/master/companies/:companyId

Nº de colaboradores -> denominador
de clients_per_employee;
tasks_per_employee ->
operational_load. CRUD pelo
manager/Master.

conveni
adas

calculate_sector_indicators (conta
conveniadas ativas -> numerador de
clients_per_employee),
calculate_company_indicators

/conveniadas, /indicators,
/dashboard,
/master/companies/:companyId

Contratos ativos e permanentes (ex:
555 da Promed). Apenas active=true
entra no cálculo. CRUD pelo
manager/Master.

Tabela

Functions/Endpoints que a tocam

Páginas que a usam

Observação

pops

upload-pop (INSERT +
storage_path),
calculate_sector_indicators (conta
POPs -> documental_complexity),
calculate_company_indicators

/pops, /indicators,
/master/companies/:companyId

POPs baixados do Drive e anexados
manualmente por setor. Arquivo
físico no bucket Storage pops sob
company_id/sector_id/.

sector_
indicato
rs

calculate_sector_indicators (INSERT
snapshot),
calculate_company_indicators
(INSERT em lote),
generate-ai-analysis (leitura dos
snapshots mais recentes)

/indicators, /ai-analysis, /dashboard,
/master/companies/:companyId

Snapshot imutável dos cinco
indicadores OTZ + status
(overload/balanced/idle). INSERT só
via RPC (service role); sem UPDATE.
Histórico de evolução.

ai_anal
yses

generate-ai-analysis (INSERT do
resultado da API Anthropic)

/ai-analysis,
/master/companies/:companyId

Diagnóstico textual +
redistribution_suggestions (jsonb) +
model_used. INSERT só via Edge
Function; sem UPDATE. Só executa
após indicadores calculados.

---

2. Function/Endpoint -> Tabelas -> Páginas (caminho inverso)

Function/Endpoint

Tabelas que toca

Página(s) que chama

Observação

current_company_id()
*(RPC, SECURITY
DEFINER)*

profiles (leitura)

Indireta — usada por todas as
policies RLS de todas as
páginas autenticadas

Helper de RLS: retorna o
company_id do usuário logado.
Evita recursão nas policies.

is_master() *(RPC,
SECURITY DEFINER)*

profiles (leitura de role)

Indireta — policies RLS; /login
para roteamento; /master/* para
gating

Helper de RLS: retorna true se
role='master'. Base da
separação Master × manager.

calculate_sector_indicat
ors(p_sector_id)
*(RPC)*

sectors, employees,
conveniadas, pops (leitura);
sector_indicators (INSERT)

/indicators (botão "Calcular
indicadores")

Calcula os cinco indicadores
OTZ do setor e grava snapshot
definindo status. Pré-requisito
para a análise da IA.

calculate_company_indi
cators(p_company_id)
*(RPC)*

companies (escopo), sectors,
employees, conveniadas, pops
(leitura); sector_indicators
(INSERT em lote)

/indicators (botão "Recalcular
empresa")

Roda
calculate_sector_indicators para
todos os setores da empresa de
uma vez.

create-company-client
*(Edge Function)*

companies (INSERT),
auth.users (cria usuário via
service role), profiles (INSERT
role=company_manager)

/master/companies/new

Só Master. Cria a
empresa-cliente + acesso
(e-mail/senha) do gestor numa
transação lógica.

generate-ai-analysis
*(Edge Function)*

sector_indicators (leitura dos
snapshots recentes),
sectors/companies (escopo);
ai_analyses (INSERT)

/ai-analysis (botão "Solicitar
análise da IA"), acessível
também via
/master/companies/:companyId

Monta prompt com indicadores
e chama a API da Anthropic
(Claude Sonnet 4.6). Só
executa se os indicadores já
foram calculados. Chave
protegida no servidor.

Function/Endpoint

Tabelas que toca

Página(s) que chama

Observação

upload-pop *(Edge
Function)*

pops (INSERT + storage_path),
sectors (valida sector_id);
Storage bucket pops (upload do
arquivo)

/pops (upload manual por setor)

Salva o arquivo em
company_id/sector_id/ e cria a
linha em pops. Fonte de
documental_complexity.

deactivate-company
*(Edge Function)*

companies (UPDATE
active=false)

/master/companies/:companyId
(ação "Desativar"),
/master/companies

Só Master. Soft-delete que
bloqueia o acesso da
empresa-cliente sem apagar
dados.

---

Notas de consistência
Sem cron jobs / sem integrações de e-mail/WhatsApp: confirmado que todos os alertas aparecem somente
dentro do sistema; nenhuma function agendada toca estas tabelas.
Única integração externa: a API da Anthropic (Claude), acessada exclusivamente pela Edge Function
generate-ai-analysis — nunca do frontend.

Órfãos: nenhuma tabela da ESTRUTURA ficou sem function nem sem página; nenhuma function ficou sem tabela
nem sem página de origem. /company-profile edita companies (perfil/tipo B2B/B2C) via CRUD direto do
Supabase client sob RLS, sem Edge Function dedicada.
