-- ATENÇÃO: o PDF do pacote traz apenas a descrição das tabelas, não o DDL.
-- Este arquivo ainda precisa receber o SQL completo (Fase 1, tarefa 2).
/*
Schemas do banco

Todas as tabelas em SQL

Modelo de dados — OTTIMIZZARE Workforce Planning
Todas as tabelas seguem o padrão Supabase: id uuid, created_at/updated_at com trigger automático, RLS
habilitado e policies por operação. O isolamento multi-tenant usa as funções auxiliares current_company_id() e
is_master() (SECURITY DEFINER) para evitar recursão de RLS.

companies
Guarda cada empresa-cliente da OTTIMIZZARE (ex: Promed) e também identifica a própria OTTIMIZZARE como
tenant master (is_master). É a raiz do isolamento multi-tenant — quase todas as outras tabelas apontam para ela.

profiles
Liga cada usuário do Supabase Auth à sua empresa (company_id) e ao seu papel (master ou company_manager).
Base de todo o controle de acesso; relaciona-se com companies.

sectors
Cada setor cadastrado por uma empresa-cliente (ex: Medicina do Trabalho), com suas horas produtivas diárias.
Relaciona-se com companies e é referenciado por employees, pops e sector_indicators.

employees
Colaboradores lotados por setor, com a quantidade de tarefas mapeadas (carga operacional). Base dos cálculos de
clientes/colaborador e carga; relaciona-se com companies e sectors.

conveniadas
Contratos ativos e permanentes da empresa (ex: os 555 da Promed), que geram carga administrativa contínua.
Relaciona-se com companies e alimenta o indicador de clientes por colaborador.

pops
Procedimentos Operacionais Padrão por setor (inclusive os baixados do Drive e anexados ao Storage), definindo a
complexidade documental. Relaciona-se com companies e sectors.

sector_indicators
Snapshot imutável dos cinco indicadores OTZ calculados para um setor num momento, formando histórico de
evolução. Relaciona-se com companies e sectors; gravado via function de cálculo.

ai_analyses
Armazena cada análise da IA (diagnóstico textual + sugestões de redistribuição em JSON) gerada para uma empresa

pela API da Anthropic. Relaciona-se com companies e com o usuário que solicitou.
*/
