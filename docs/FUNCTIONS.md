> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

Functions

Toda a lógica de backend

FUNCTIONS — OTTIMIZZARE Workforce Planning
Documentação canônica de todas as functions/endpoints do backend Supabase do OTTIMIZZARE Workforce
Planning. Os nomes de function, tabelas e colunas abaixo são usados literalmente conforme a ESTRUTURA. Onde
uma regra do PROCESSO exigiu uma function não detalhada na ESTRUTURA, ela aparece marcada como
[EXTENSÃO].
Backend: Supabase (PostgreSQL + Auth + Storage + Edge Functions + RLS).
Build: Claude Code + Supabase (caminho técnico — você pediu para construir no Claude com a IA da Anthropic
integrada).
Padrão de segurança: nenhuma chave de API externa (Anthropic) vai ao frontend — toda integração passa por
Edge Functions com service_role. Todas as tabelas têm RLS; a regra base do tenant é company_id =
current_company_id() OR is_master().

---

Edge Functions
Todas as Edge Functions são escritas em Deno (TypeScript), nomes em kebab-case, e invocadas via
supabase.functions.invoke(...) a partir do frontend. Cada uma valida o JWT do chamador (exceto onde

indicado) e usa a service_role internamente apenas para operações privilegiadas.
---

create-company-client
Propósito: permite ao Master (OTTIMIZZARE) cadastrar uma nova empresa-cliente e criar o acesso do gestor
dela em uma única operação.
Autenticação exigida: usuário logado com `role = master` (admin). Rejeita qualquer chamador não-master.
Input (body):
json

{
"name": "Promed",
"client_type": "b2b",
// "b2b" | "b2c"
"manager_email": "gestor@promed.com",
"manager_password": "senhaInicial123",
"manager_full_name": "Nome do Gestor"
}

Output (retorno):
json

{
"company": { "id": "uuid", "name": "Promed", "client_type": "b2b", "active": true },

"manager_profile": { "id": "uuid", "email": "gestor@promed.com", "role": "company_manager" }
}

Regras de negócio / validações:
Só executa se is_master() for verdadeiro para o chamador — caso contrário retorna 403.
Valida client_type " {b2b, b2c} (CHECK espelhado da coluna companies.client_type).
Valida que manager_email ainda não existe em auth.users; se existir, retorna 409.
Cria o registro em companies com is_master=false, active=true e created_by = auth.uid() do Master.
Cria o usuário no Supabase Auth (service role) com email + senha e email_confirm=true (acesso controlado,
sem fluxo de confirmação).
Cria a linha em profiles com company_id da nova empresa, role='company_manager', email e full_name
.
Operação transacional por compensação: se a criação do profile falhar, remove o usuário Auth e o
company criados para não deixar órfãos.

---

generate-ai-analysis
Propósito: reúne os indicadores OTZ mais recentes da empresa, chama a API da Anthropic (Claude) e grava o
diagnóstico textual + sugestões de redistribuição em ai_analyses.
Autenticação exigida: usuário logado — Master (para qualquer empresa) ou `company_manager` da própria
empresa. A function valida que o company_id solicitado pertence ao chamador (ou que ele é master).
Input (body):
json

{ "company_id": "uuid" }

Output (retorno):
json

{
"analysis": {
"id": "uuid",
"summary": "Diagnóstico interpretativo por setor...",
"redistribution_suggestions": [
{ "from_sector_id": "uuid", "to_sector_id": "uuid", "employees": 2, "reason": "..." }
],
"model_used": "claude-sonnet-4.6",
"created_at": "timestamptz"
}
}

Regras de negócio / validações:
Pré-condição obrigatória: só executa se já existir pelo menos um snapshot em sector_indicators para os
setores da empresa (regra: a IA só gera recomendações após os indicadores terem sido calculados). Se não
houver indicadores, retorna 412 Precondition Failed.
Carrega o snapshot mais recente (calculated_at) de cada setor via company_id.
Monta o prompt com os cinco indicadores de cada setor (clients_per_employee, operational_load,
documental_complexity, available_productive_hours, occupancy_index, status).

Chama a Anthropic com Claude Sonnet 4.6 por padrão (modelo informado em model_used); grava o
diagnóstico em summary e as sugestões estruturadas em redistribution_suggestions (jsonb).
A sugestão de redistribuição deve priorizar equilibrar a carga entre setores sem obrigatoriamente aumentar
o quadro total (regra de negócio refletida no prompt).
Grava a linha em ai_analyses via service_role (INSERT não é permitido pelo client por RLS) com
requested_by = auth.uid().

A chave ANTHROPIC_API_KEY vive apenas como secret da Edge Function — nunca exposta ao frontend.
---

upload-pop
Propósito: recebe o arquivo de POP (baixado do Drive) de um setor, salva no Storage e registra a linha em pops.
Autenticação exigida: usuário logado — `company_manager` da própria empresa ou Master. Valida que o
sector_id pertence a uma empresa acessível pelo chamador.

Input (body): multipart/form-data ou JSON com arquivo em base64:
json

{
"sector_id": "uuid",
"title": "POP - Emissão de ASO",
"file_base64": "<conteúdo>",
"file_name": "pop-aso.pdf",
"content_type": "application/pdf"
}

Output (retorno):
json

{
"pop": { "id": "uuid", "title": "POP - Emissão de ASO", "storage_path":
"company_id/sector_id/pop-aso.pdf" }
}

Regras de negócio / validações:
Resolve o company_id a partir do sector_id e valida que company_id = current_company_id() ou
is_master().

Salva o arquivo no bucket privado `pops` sob o caminho company_id/sector_id/<file_name> (chave de
isolamento multi-tenant do Storage).
Cria a linha em pops com company_id, sector_id, title e storage_path.
Cada POP registrado aumenta a complexidade documental do setor (contabilizada depois em
calculate_sector_indicators).

Valida tipo/tamanho do arquivo (ex: PDF/doc; rejeita se exceder limite configurado).
---

deactivate-company
Propósito: o Master desativa uma empresa-cliente, bloqueando o acesso dela ao sistema.
Autenticação exigida: usuário logado com `role = master` (admin).
Input (body):
json

{ "company_id": "uuid" }

Output (retorno):
{ "company": { "id": "uuid", "active": false } }

json

Regras de negócio / validações:
Só executa se is_master() — caso contrário 403.
Faz soft-delete: UPDATE companies SET active=false (os dados históricos permanecem para
consulta/auditoria).
Impede desativar uma empresa com is_master=true (a própria OTTIMIZZARE não pode ser desativada) —
retorna 400.

Opcionalmente invalida/ban dos usuários gestores daquela empresa no Auth (service role), garantindo que não
consigam logar enquanto active=false.
---

Postgres Functions (RPC/triggers)
Funções em snake_case. As RPCs chamáveis pelo client respeitam RLS; os helpers de RLS são SECURITY DEFINER
para evitar recursão de policy.
---

current_company_id()
Tipo: função helper `SECURITY DEFINER` (usada dentro de policies RLS; não chamada diretamente pelo
frontend).
Propósito: retornar o company_id do usuário autenticado, lendo da tabela profiles.
Input: nenhum (usa auth.uid() internamente).
Output: uuid — o company_id do usuário logado (ou null se não houver profile).
Regras que aplica: base de todas as policies de tenant — um registro só é visível/editável se company_id =
current_company_id() (combinado com is_master()).

Quando dispara: avaliada pelo PostgreSQL a cada checagem de policy em SELECT/INSERT/UPDATE/DELETE das
tabelas com RLS.
---

is_master()
Tipo: função helper `SECURITY DEFINER` (usada em policies RLS e validada por Edge Functions).
Propósito: retornar true se o usuário logado tem role = 'master' em profiles.
Input: nenhum (usa auth.uid()).
Output: boolean.
Regras que aplica: habilita a regra "Master vê/gerencia todas as empresas"; combinada com
current_company_id() nas policies de todas as tabelas.

Quando dispara: avaliada a cada checagem de policy; também chamada por create-company-client e
deactivate-company para autorização.

---

calculate_sector_indicators(p_sector_id uuid)
Tipo: RPC chamável pelo client (supabase.rpc('calculate_sector_indicators', { p_sector_id })).
Propósito: calcular os cinco indicadores da metodologia OTZ para um setor e gravar um novo snapshot em
sector_indicators.

Input: p_sector_id uuid — setor a calcular.
Output: a linha recém-criada em sector_indicators (id, os cinco indicadores e o status).
Regras de negócio / cálculo:
Autorização: só calcula se o setor pertencer à empresa do chamador (company_id =
current_company_id()) ou se is_master(); caso contrário levanta exceção.

Pré-condição: só calcula quando os dados-base do setor estão preenchidos (há colaboradores, há
conveniadas ativas, horas produtivas definidas) — regra: os indicadores OTZ só são calculados quando os
dados-base do setor estiverem preenchidos.
`clients_per_employee` = nº de conveniadas ativas da empresa ÷ nº de employees do setor.
`operational_load` = soma de employees.tasks_per_employee do setor.
`documental_complexity` = contagem de pops do setor.
`available_productive_hours` = sectors.daily_productive_hours confrontado com a demanda estimada.
`occupancy_index` = relação demanda operacional ÷ capacidade instalada do setor.
`status` = classifica em overload (sobrecarga), balanced (equilíbrio) ou idle (ociosidade) a partir do
occupancy_index e das faixas de corte da metodologia OTZ. (Faixas numéricas de corte assumidas conforme

SUPOSIÇÃO do PROCESSO, por não terem sido fornecidas.)
Grava snapshot imutável (um novo registro por cálculo, formando histórico por calculated_at); INSERT feito
via a própria function (privilégio de escrita em sector_indicators).
Quando dispara: chamada HTTP via RPC quando o gestor clica em "Calcular indicadores" na rota
/indicators.

---

calculate_company_indicators(p_company_id uuid)
Tipo: RPC chamável pelo client (supabase.rpc('calculate_company_indicators', { p_company_id })).
Propósito: recalcular os indicadores OTZ de todos os setores da empresa de uma só vez.
Input: p_company_id uuid.
Output: conjunto/array dos snapshots gerados (um por setor), ou contagem de setores processados.
Regras de negócio:
Autorização: só executa se p_company_id = current_company_id() ou is_master().
Itera sobre todos os sectors da empresa e invoca calculate_sector_indicators(sector.id) para cada
um.
Setores sem dados-base suficientes são pulados (ou sinalizados), seguindo a mesma pré-condição de
calculate_sector_indicators.

Quando dispara: chamada HTTP via RPC no botão "Recalcular empresa" da rota /indicators (ou no painel
master ao abrir /master/companies/:companyId).
---

handle_new_sector_indicator — trigger de imutabilidade [EXTENSÃO]
Tipo: trigger de tabela (BEFORE UPDATE em sector_indicators).
Propósito: reforçar no banco a regra de que snapshots de indicadores são imutáveis (a ESTRUTURA define
"UPDATE: Ninguém" para sector_indicators). Esta trigger é uma extensão defensiva para garantir a invariante
também contra service_role.
Input/Output: recebe NEW/OLD; levanta exceção em qualquer tentativa de UPDATE.
Regras que aplica: bloqueia alterações em snapshots já gravados, preservando o histórico de evolução do
dimensionamento (suposição do PROCESSO: histórico consultável).
Quando dispara: em qualquer UPDATE sobre a tabela sector_indicators.
---

set_profile_on_signup — trigger de consistência de profile [EXTENSÃO]
Tipo: trigger de tabela (AFTER INSERT em auth.users), SECURITY DEFINER.
Propósito: garantir integridade entre auth.users e profiles. Como os usuários são criados exclusivamente pela
Edge Function create-company-client (que já insere em profiles), esta trigger atua como salvaguarda: se
um usuário for criado sem profile correspondente, sinaliza/bloqueia o acesso até que o profile exista.
Input/Output: recebe NEW (novo usuário Auth); não há saída direta.
Regras que aplica: assegura que todo usuário autenticado tenha company_id e role — sem isso,
current_company_id() e is_master() retornariam nulo e o RLS negaria tudo (fail-safe).

Quando dispara: em INSERT na tabela auth.users.
---

Observações sobre Cron Jobs (pg_cron)
Não há Cron Jobs neste sistema. Você confirmou que não há alertas automáticos e que todas as recomendações
aparecem somente dentro do sistema, sob demanda. Portanto, nem calculate_* nem generate-ai-analysis
são agendados: são sempre disparados por ação do usuário (gestor ou Master) nas rotas /indicators e
/ai-analysis.

---

Mapa resumido function -> gatilho

Function

Tipo

Disparo

create-company-client

Edge (admin)

Ação "Cadastrar empresa" em
/master/companies/new

generate-ai-analysis

Edge (logado)

Botão "Solicitar análise da IA" em /ai-analysis

upload-pop

Edge (logado)

Upload de POP por setor em /pops

deactivate-company

Edge (admin)

Ação "Desativar" em /master/companies

current_company_id()

Helper RLS (SECURITY
DEFINER)

Avaliação de policy em toda tabela

is_master()

Helper RLS (SECURITY
DEFINER)

Avaliação de policy + autorização em Edge
Functions

calculate_sector_indicators(p_sector_id)

RPC

Botão "Calcular indicadores" em /indicators

calculate_company_indicators(p_compan
y_id)

RPC

Botão "Recalcular empresa"

handle_new_sector_indicator
[EXTENSÃO]

Trigger

UPDATE em sector_indicators

set_profile_on_signup [EXTENSÃO]

Trigger

INSERT em auth.users
