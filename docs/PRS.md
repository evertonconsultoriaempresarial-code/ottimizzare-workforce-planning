> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

PRS

Especificação do sistema

1. Requisitos de sistema
Os requisitos de sistema (RS) abaixo são técnicos e testáveis e rastreiam os requisitos funcionais (RF) inferidos do
PROCESSO e da ESTRUTURA do OTTIMIZZARE Workforce Planning. Convenção de RFs inferidos:
RF-01 — Autenticação por e-mail e senha com redirecionamento por papel (Master / gestor).
RF-02 — Master cadastra e gerencia empresas-clientes e cria o acesso do gestor.
RF-03 — Isolamento multi-tenant: cada empresa-cliente só vê/edita seus próprios dados.
RF-04 — Gestor define o perfil da empresa (tipo de cliente B2B/B2C).
RF-05 — CRUD de setores com horas produtivas diárias.
RF-06 — CRUD de colaboradores por setor com tarefas por colaborador (carga operacional).
RF-07 — CRUD de clientes/Conveniadas (contratos ativos permanentes, ex: 555 da Promed).
RF-08 — Upload e gestão de POPs por setor (arquivos baixados do Drive).
RF-09 — Cálculo dos cinco indicadores da metodologia OTZ por setor e por empresa.
RF-10 — Classificação de status do setor (sobrecarga / equilíbrio / ociosidade).
RF-11 — Análise da IA (Claude): diagnóstico textual + sugestões de redistribuição.
RF-12 — Histórico consultável de indicadores e de análises da IA.
RF-13 — Master desativa o acesso de uma empresa-cliente.
--RS-01: O endpoint /login deve autenticar exclusivamente via Supabase Auth com e-mail + senha (sem OAuth/magic
link) e, após sucesso, consultar profiles.role para redirecionar master -> /master/companies e
company_manager -> /dashboard; credenciais inválidas devem retornar erro sem revelar se o e-mail existe.

Rastreia: RF-01
RS-02: A Edge Function create-company-client deve, em uma única operação transacional lógica, criar a linha em
companies, criar o usuário gestor no Supabase Auth (via service role) e inserir a linha correspondente em profiles

com role = 'company_manager'; se qualquer etapa falhar, nenhuma linha órfã pode permanecer.
Rastreia: RF-02
RS-03: A Edge Function create-company-client deve ser executável apenas por usuário autenticado cujo
is_master() retorne true; qualquer chamada por company_manager deve ser rejeitada com HTTP 403.

Rastreia: RF-02
RS-04: Toda tabela de dados (companies, profiles, sectors, employees, conveniadas, pops,
sector_indicators, ai_analyses) deve ter RLS habilitado de modo que um company_manager só retorne/edite

linhas onde company_id = current_company_id(), enquanto is_master() acessa todas; um teste com dois
tenants distintos deve comprovar que o tenant A nunca enxerga registros do tenant B.

Rastreia: RF-03
RS-05: A tela /company-profile deve exigir que companies.client_type seja b2b ou b2c (CHECK no banco) e
rejeitar qualquer outro valor com erro de validação.
Rastreia: RF-04
RS-06: O endpoint de criação/edição de sectors deve validar que daily_productive_hours >= 0 (numeric) e que
company_id seja igual ao current_company_id() do gestor (ou qualquer um, se Master).

Rastreia: RF-05
RS-07: O endpoint de criação/edição de employees deve exigir sector_id pertencente à mesma empresa do
colaborador e validar tasks_per_employee >= 0 (integer).
Rastreia: RF-06
RS-08: O endpoint de conveniadas deve permitir marcar active (contrato ativo/permanente) e, no cálculo,
considerar apenas active = true; a contagem não deve depender da quantidade de pessoas atendidas por mês.
Rastreia: RF-07
RS-09: A Edge Function upload-pop deve salvar o arquivo no bucket privado pops sob o caminho
company_id/sector_id/ e criar a linha em pops com storage_path; uploads para company_id diferente do

solicitante (quando não-Master) devem ser rejeitados.
Rastreia: RF-08
RS-10: A RPC calculate_sector_indicators(p_sector_id uuid) deve calcular clients_per_employee =
conveniadas ativas ÷ nº de colaboradores do setor, operational_load = soma de tasks_per_employee

, documental_complexity = contagem de POPs, available_productive_hours = daily_productive_hours,
occupancy_index = demanda ÷ capacidade, e gravar um novo snapshot em sector_indicators.

Rastreia: RF-09
RS-11: A RPC calculate_sector_indicators deve tratar divisão por zero: se o setor tiver 0 colaboradores,
clients_per_employee deve retornar NULL (ou sinalizar status overload) em vez de gerar erro de execução.

Rastreia: RF-09
RS-12: A RPC calculate_company_indicators(p_company_id uuid) deve iterar sobre todos os setores da
empresa chamando calculate_sector_indicators e gravar um snapshot por setor em uma única execução
("Recalcular empresa").
Rastreia: RF-09
RS-13: Cada snapshot em sector_indicators deve ter status " {overload, balanced, idle} (CHECK), derivado
das faixas do occupancy_index, e nunca pode ser alterado após a gravação (sem policy de UPDATE — snapshot
imutável).
Rastreia: RF-10
RS-14: A Edge Function generate-ai-analysis deve rejeitar a execução (retornar erro de pré-condição) caso não
exista pelo menos um snapshot recente em sector_indicators para a empresa, garantindo que a IA só rode após
os indicadores calculados.
Rastreia: RF-11
RS-15: A Edge Function generate-ai-analysis deve montar o prompt a partir dos sector_indicators mais
recentes da empresa, chamar a API da Anthropic (Claude) usando a API key de variável de ambiente, e gravar

summary (diagnóstico) e redistribution_suggestions (jsonb) em ai_analyses, registrando model_used.

Rastreia: RF-11
RS-16: As sugestões de redistribuição retornadas pela IA devem priorizar equilíbrio entre setores sem
obrigatoriamente aumentar o quadro total; a estrutura redistribution_suggestions (jsonb) deve conter, por item,
setor de origem, setor de destino e quantidade sugerida de colaboradores.
Rastreia: RF-11
RS-17: A tela /ai-analysis e a tela /indicators devem listar o histórico ordenado por created_at/
calculated_at desc, permitindo comparar a evolução do dimensionamento ao longo do tempo.

Rastreia: RF-12
RS-18: A Edge Function deactivate-company deve, apenas para Master, definir companies.active = false e, a
partir disso, bloquear o login/retorno de dados dos usuários daquela empresa (acesso negado em RLS/auth).
Rastreia: RF-13
RS-19: As linhas em sector_indicators e ai_analyses só podem ser inseridas por service role (via RPC/Edge
Function), nunca diretamente pelo frontend com a chave anon.
Rastreia: RF-09, RF-11
RS-20: Todas as rotas de frontend (exceto /login) devem exigir sessão autenticada; o acesso a rotas /master/*
deve ser bloqueado no cliente e no servidor (RLS) para quem não é master.
Rastreia: RF-01, RF-03
---

2. Arquitetura
O sistema é uma aplicação web multi-tenant em três camadas, 100% sobre Supabase no backend. A IA é acionada
sob demanda (não em tempo real), sempre através de Edge Functions para proteger a API key da Anthropic.
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
% CAMADA 1 — FRONTEND (navegador web, desktop/mobile)
%
% React + Tailwind (build via Claude Code)
%
% Rotas:
%
%
/login
%
%
Master: /master/companies /master/companies/new
%
%
/master/companies/:companyId
%
%
Gestor: /dashboard /company-profile /sectors /employees %
%
/conveniadas /pops /indicators /ai-analysis
%
%%%%%%%%%%%%%%%%%,%%%%%%%%%%%%%%%%%%%%%%%%%%%%,%%%%%%%%%%%%%%%%%%%
% supabase-js (anon key)
% invoke Edge Functions
% (sujeito a RLS)
%
%¼
%¼
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
% CAMADA 2 — BACKEND SUPABASE
%
%
%
% Auth (e-mail + senha) %%%º profiles(company_id, role)
%
%
%
% PostgreSQL + RLS
%
%
companies · profiles · sectors · employees · conveniadas
%
%
pops · sector_indicators · ai_analyses
%
%
RPCs: calculate_sector_indicators,
%
%
calculate_company_indicators,
%

%
current_company_id(), is_master()
%
%
%
% Storage (bucket privado "pops": company_id/sector_id/…)
%
%
%
% Edge Functions (Deno, service role):
%
%
create-company-client · generate-ai-analysis
%
%
upload-pop · deactivate-company
%
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%,%%%%%%%%%%%%%%%%%%%%%%%%%%%
% HTTPS (API key em env)
%¼
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
% CAMADA 3 — INTEGRAÇÃO EXTERNA
%
% API Anthropic (Claude Sonnet 4.6)
%
%
-> diagnóstico textual + sugestões de redistribuição
%
%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%

Fluxo-chave (dimensionamento): o gestor preenche setores, colaboradores, Conveniadas e POPs -> clica em
"Calcular indicadores" (RPC grava snapshot em sector_indicators com status) -> clica em "Solicitar análise da IA"
-> generate-ai-analysis lê os snapshots, chama a API Claude e grava em ai_analyses -> o resultado aparece
em /ai-analysis. Não há cron jobs, pois você confirmou que não há alertas automáticos — tudo é sob demanda,
dentro do sistema.
---

3. Stack tecnológica
Backend — Supabase (não negociável):
PostgreSQL + RLS — modelo multi-tenant (companies, profiles, sectors, employees, conveniadas, pops,
sector_indicators, ai_analyses) com isolamento por company_id.

Auth — e-mail + senha, exatamente como você pediu ("cadastro do cliente simples com email e senha"). Sem
OAuth/magic link, pois o acesso é controlado: só a OTTIMIZZARE (Master) cria os acessos das empresas-clientes.
Storage — bucket privado pops para os arquivos baixados do Drive e anexados por setor.
Edge Functions (Deno) — lógica server-side: cadastro de empresa, upload de POP, desativação e a chamada à
API da Anthropic (protege a API key).
RPCs Postgres — fórmulas da metodologia OTZ (calculate_sector_indicators,
calculate_company_indicators) executadas no banco, próximas aos dados.

Realtime / Cron — disponíveis no Supabase, porém não utilizados neste escopo: não há alertas automáticos
nem automação recorrente (você confirmou).
Frontend — caminho de build: Claude Code + Supabase. Essa escolha é ancorada diretamente na sua resposta:
"Quero fazer o sistema no CLAUD... já colocando a IA integrada do Claude para análise dos relatórios". Isso sinaliza
intenção e capacidade de usar desenvolvimento assistido por IA com acesso a código — então o caminho técnico
(Claude Code sobre Supabase) é o adequado, e não o Lovable (default para leigos). O Claude Code dá flexibilidade
total para implementar as fórmulas da metodologia OTZ, as Edge Functions de análise e a integração com a API da
Anthropic. A stack de frontend recomendada ao time técnico é React + Tailwind, por compatibilidade com o
ecossistema Supabase e deploy simples (web-only, responsivo — como você pediu).
Integração de IA: Claude Sonnet 4.6 (~US$3/Mtok in, US$15/Mtok out) como modelo padrão — melhor equilíbrio
qualidade/custo para interpretar os cinco indicadores OTZ e redigir diagnósticos + sugestões de redistribuição. Como
as análises são sob demanda (não em tempo real), o custo mensal tende a ficar em poucos dólares por
empresa-cliente. Para relatórios de máxima profundidade em empresas grandes, dá para escalar pontualmente para
Claude Opus 4.8 (~US$5/Mtok in, US$25/Mtok out).

Custos (runtime): Supabase Pro R$125/mês (recomendado pelo multi-tenant com RLS, Storage de POPs e Edge
Functions; o Free tier atende um piloto inicial com poucas empresas) + API Claude por uso. O Claude Code é
ferramenta de desenvolvimento do time, não custo de runtime.
---

4. Segurança
Autenticação: Supabase Auth (e-mail + senha). Cada usuário tem exatamente uma linha em profiles com
company_id e role (master ou company_manager). O redirecionamento pós-login depende do role.

RLS por tabela (helpers SECURITY DEFINER current_company_id() e is_master() para evitar recursão):

Tabela

SELECT

INSERT

UPDATE

DELETE

compani
es

Master: todas; manager: só a
própria

Só Master

Master: qualquer; manager: só a própria
(sem alterar is_master)

Só Master (ou
soft-delete via active)

profiles

Master: todos; manager: só os
da própria empresa

Só Master

Master; próprio usuário edita o próprio
nome

Só Master

sectors

Master ou manager da mesma
empresa

Manager da própria
empresa ou Master

idem

idem

employe
es

Master ou manager da mesma
empresa

Manager da própria
empresa ou Master

idem

idem

convenia
das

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

sector_in
dicators

Master ou manager da mesma
empresa

Só via service role
(após cálculo)

Ninguém (imutável)

Master ou manager da
mesma empresa

ai_analys
es

Master ou manager da mesma
empresa

Só via Edge Function
(service role)

Ninguém

Master ou manager da
mesma empresa

Storage: bucket pops privado; policy de acesso por pasta company_id/…, com leitura/escrita restrita a membros da
empresa ou Master. URLs de download são assinadas e temporárias.
Segredos e API keys: a chave da API da Anthropic (Claude) e a service_role key nunca ficam no frontend nem
hardcoded — são lidas exclusivamente de variáveis de ambiente das Edge Functions. O frontend usa apenas a anon
key, sempre sujeita a RLS. As chamadas à IA e todas as operações privilegiadas (cadastro de empresa, upload,

desativação, inserção de indicadores/análises) passam por Edge Functions.
LGPD / dados sensíveis: o sistema armazena dados de RH (nomes de colaboradores, estrutura de setores,
contratos/Conveniadas). Esses dados são de titularidade de cada empresa-cliente e isolados por tenant via RLS —
nenhuma empresa acessa dados de outra. Recomenda-se: (a) coletar apenas o necessário (nome do colaborador e
carga de tarefas, sem dados médicos/pessoais extras nos POPs sensíveis); (b) deactivate-company como
mecanismo de corte de acesso; (c) possibilidade de exclusão definitiva de dados de uma empresa a pedido (direito de
eliminação); (d) prompts enviados à IA devem conter os indicadores agregados dos setores, evitando expor dados
pessoais desnecessários dos colaboradores.

---

5. Performance
Carga/volume esperado (ancorado nas suas respostas): a OTTIMIZZARE é uma consultoria que gerencia várias
empresas-clientes; cada empresa (ex: Promed) tem tipicamente poucos setores e um número contido de
colaboradores, mas pode ter um volume relevante de contratos — a Promed cita 555 Conveniadas ativas. O uso é
operacional e sob demanda (inserção manual de dados + cálculos e análises acionados por clique), não é um sistema
de alto QPS nem tempo real. Isso mantém a carga baixa e bem servida pelo Supabase Pro.
Índices críticos (já previstos na ESTRUTURA): filtros por tenant e por relacionamento são os caminhos quentes —
idx_sectors_company_id, idx_employees_company_id + idx_employees_sector_id
idx_conveniadas_company_id + idx_conveniadas_active (a contagem de contratos ativos é usada no cálculo

de clients_per_employee)
idx_pops_company_id + idx_pops_sector_id (contagem para documental_complexity)
idx_sector_indicators_company_id + idx_sector_indicators_sector_id +
idx_sector_indicators_calculated_at (histórico e último snapshot)
idx_ai_analyses_company_id + idx_ai_analyses_created_at (histórico das análises)
idx_profiles_company_id + idx_profiles_role (resolução de RLS/login)

Cálculos OTZ: executados como RPCs no Postgres (próximas aos dados), com agregações simples (contagens e
somas) sobre volumes pequenos por setor — resposta praticamente instantânea mesmo para empresas com
centenas de Conveniadas.
Limites conhecidos a respeitar:
Timeout de Edge Function (~60s): a generate-ai-analysis depende da latência da API Claude. Para
empresas com muitos setores, montar um prompt consolidado (indicadores agregados) em vez de uma chamada
por setor, mantendo a execução dentro do limite. Para relatórios muito grandes, considerar
paginação/segmentação da análise.
Tamanho de payload / upload de POPs: definir um limite de tamanho por arquivo no bucket pops; arquivos
grandes do Drive devem ser validados no cliente antes do upload via upload-pop.
Custo da IA: por ser por uso, a análise deve ser acionada manualmente (botão), evitando recálculos
desnecessários; o histórico em ai_analyses permite reaproveitar análises anteriores sem nova chamada.
Imutabilidade dos snapshots: sector_indicators não sofre UPDATE — cada recálculo gera uma nova linha, o
que preserva o histórico sem contenção de locks.
