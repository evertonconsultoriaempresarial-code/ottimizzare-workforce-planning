-- =============================================================================
-- OTTIMIZZARE Workforce Planning — db/schemas.sql
-- Fonte dos nomes: docs/ESTRUTURA.md §1 (modelo de dados) e §2 (RLS).
--
-- Como rodar: Supabase > SQL Editor > colar este arquivo inteiro > Run.
-- O script é idempotente (pode ser rodado de novo sem erro) e transacional
-- (se algo falhar, nada é aplicado).
--
-- Conteúdo:
--   1. 8 tabelas, com CHECKs e FKs
--   2. índices de docs/ESTRUTURA.md
--   3. helpers SECURITY DEFINER current_company_id() e is_master()
--   4. RLS habilitado em todas as tabelas (sem policies ainda = nega tudo
--      para anon/authenticated; as policies são a Fase 1, tarefa 3)
--
-- Ainda NÃO contém (próximas tarefas da Fase 1): policies RLS por operação,
-- bucket "pops" do Storage, triggers [EXTENSÃO] de docs/FUNCTIONS.md e as
-- RPCs calculate_* (Fase 2).
-- =============================================================================

begin;

-- gen_random_uuid() é nativo no Postgres 13+ (Supabase usa 15+).

-- -----------------------------------------------------------------------------
-- 1. Tabelas
-- -----------------------------------------------------------------------------

-- companies: cada empresa-cliente (ex: Promed) e a própria OTTIMIZZARE (is_master)
create table if not exists public.companies (
  id          uuid        primary key default gen_random_uuid(),
  name        text        not null,
  client_type text        not null constraint companies_client_type_check
                            check (client_type in ('b2b', 'b2c')),
  is_master   boolean     not null default false,
  active      boolean     not null default true,
  created_by  uuid        references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- profiles: liga auth.users à empresa e ao papel
create table if not exists public.profiles (
  id          uuid        primary key references auth.users (id) on delete cascade,
  company_id  uuid        not null references public.companies (id) on delete cascade,
  role        text        not null constraint profiles_role_check
                            check (role in ('master', 'company_manager')),
  full_name   text,
  email       text        not null,
  created_at  timestamptz not null default now()
);

-- sectors: setores de uma empresa-cliente
create table if not exists public.sectors (
  id                     uuid        primary key default gen_random_uuid(),
  company_id             uuid        not null references public.companies (id) on delete cascade,
  name                   text        not null,
  daily_productive_hours numeric     not null default 0
                           constraint sectors_daily_productive_hours_check
                           check (daily_productive_hours >= 0),          -- RS-06
  created_at             timestamptz not null default now(),
  -- alvo das FKs compostas abaixo: garante que employees/pops/sector_indicators
  -- apontem para um setor da MESMA empresa (RS-07, isolamento multi-tenant)
  constraint sectors_id_company_id_key unique (id, company_id)
);

-- employees: colaboradores por setor (carga operacional)
create table if not exists public.employees (
  id                 uuid        primary key default gen_random_uuid(),
  company_id         uuid        not null references public.companies (id) on delete cascade,
  sector_id          uuid        not null,
  full_name          text        not null,
  tasks_per_employee integer     not null default 0
                       constraint employees_tasks_per_employee_check
                       check (tasks_per_employee >= 0),
  created_at         timestamptz not null default now(),
  -- restrict: excluir um setor com colaboradores exige realocá-los antes
  constraint employees_sector_same_company_fkey
    foreign key (sector_id, company_id) references public.sectors (id, company_id) on delete restrict
);

-- conveniadas: contratos ativos/permanentes (ex: os 555 da Promed)
create table if not exists public.conveniadas (
  id          uuid        primary key default gen_random_uuid(),
  company_id  uuid        not null references public.companies (id) on delete cascade,
  name        text        not null,
  active      boolean     not null default true,
  notes       text,
  created_at  timestamptz not null default now()
);

-- pops: Procedimentos Operacionais Padrão por setor (complexidade documental)
create table if not exists public.pops (
  id           uuid        primary key default gen_random_uuid(),
  company_id   uuid        not null references public.companies (id) on delete cascade,
  sector_id    uuid        not null,
  title        text        not null,
  storage_path text,
  created_at   timestamptz not null default now(),
  constraint pops_sector_same_company_fkey
    foreign key (sector_id, company_id) references public.sectors (id, company_id) on delete restrict
);

-- sector_indicators: snapshot dos 5 indicadores OTZ de um setor (histórico)
create table if not exists public.sector_indicators (
  id                         uuid        primary key default gen_random_uuid(),
  company_id                 uuid        not null references public.companies (id) on delete cascade,
  sector_id                  uuid        not null,
  clients_per_employee       numeric,
  operational_load           numeric,
  documental_complexity      integer,
  available_productive_hours numeric,
  occupancy_index            numeric,
  status                     text        constraint sector_indicators_status_check
                                           check (status in ('overload', 'balanced', 'idle')),  -- RS-13
  calculated_at              timestamptz not null default now(),
  -- cascade: o histórico de um setor excluído não tem mais a quem se referir
  constraint sector_indicators_sector_same_company_fkey
    foreign key (sector_id, company_id) references public.sectors (id, company_id) on delete cascade
);

-- ai_analyses: diagnóstico da IA + sugestões de redistribuição
create table if not exists public.ai_analyses (
  id                        uuid        primary key default gen_random_uuid(),
  company_id                uuid        not null references public.companies (id) on delete cascade,
  summary                   text        not null,
  redistribution_suggestions jsonb,
  model_used                text,
  requested_by              uuid        references auth.users (id) on delete set null,
  created_at                timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Índices (nomes literais de docs/ESTRUTURA.md)
-- -----------------------------------------------------------------------------

create index if not exists idx_companies_active                  on public.companies (active);
create index if not exists idx_companies_created_by              on public.companies (created_by);
create index if not exists idx_profiles_company_id               on public.profiles (company_id);
create index if not exists idx_profiles_role                     on public.profiles (role);
create index if not exists idx_sectors_company_id                on public.sectors (company_id);
create index if not exists idx_employees_company_id              on public.employees (company_id);
create index if not exists idx_employees_sector_id               on public.employees (sector_id);
create index if not exists idx_conveniadas_company_id            on public.conveniadas (company_id);
create index if not exists idx_conveniadas_active                on public.conveniadas (active);
create index if not exists idx_pops_company_id                   on public.pops (company_id);
create index if not exists idx_pops_sector_id                    on public.pops (sector_id);
create index if not exists idx_sector_indicators_company_id      on public.sector_indicators (company_id);
create index if not exists idx_sector_indicators_sector_id       on public.sector_indicators (sector_id);
create index if not exists idx_sector_indicators_calculated_at   on public.sector_indicators (calculated_at);
create index if not exists idx_ai_analyses_company_id            on public.ai_analyses (company_id);
create index if not exists idx_ai_analyses_created_at            on public.ai_analyses (created_at);

-- -----------------------------------------------------------------------------
-- 3. Helpers de RLS (SECURITY DEFINER: leem profiles ignorando o RLS dela,
--    o que evita recursão quando as policies de profiles usarem estas funções)
-- -----------------------------------------------------------------------------

-- company_id do usuário logado (null se não houver profile → RLS nega tudo)
create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.company_id from public.profiles p where p.id = auth.uid()
$$;

-- true se o usuário logado tem role = 'master'
create or replace function public.is_master()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'master' from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

comment on function public.current_company_id() is 'Helper de RLS: company_id do usuário autenticado (docs/FUNCTIONS.md).';
comment on function public.is_master()          is 'Helper de RLS: true se o usuário autenticado é Master OTTIMIZZARE (docs/FUNCTIONS.md).';

-- Só usuários logados (e o backend) executam os helpers.
revoke execute on function public.current_company_id() from public, anon;
revoke execute on function public.is_master()          from public, anon;
grant  execute on function public.current_company_id() to authenticated, service_role;
grant  execute on function public.is_master()          to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. RLS habilitado em todas as tabelas (SKILL.md: "toda tabela nasce com RLS").
--    Sem policies, anon/authenticated não leem nem gravam nada até a tarefa 3.
-- -----------------------------------------------------------------------------

alter table public.companies         enable row level security;
alter table public.profiles          enable row level security;
alter table public.sectors           enable row level security;
alter table public.employees         enable row level security;
alter table public.conveniadas       enable row level security;
alter table public.pops              enable row level security;
alter table public.sector_indicators enable row level security;
alter table public.ai_analyses       enable row level security;

commit;
